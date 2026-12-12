-- Backend audit 2026-12-12: home/catalog order by Komik.updatedAt, popular
-- groupBy on History/Bookmark contentId, chapter lists by komikId+createdAt.
-- Idempotent; plain (non-concurrent) indexes, tables are small.
CREATE INDEX IF NOT EXISTS "Komik_updatedAt_idx" ON "Komik" ("updatedAt");
CREATE INDEX IF NOT EXISTS "KomikChapter_komikId_createdAt_idx" ON "KomikChapter" ("komikId", "createdAt");
CREATE INDEX IF NOT EXISTS "Bookmark_contentType_contentId_idx" ON "Bookmark" ("contentType", "contentId");
CREATE INDEX IF NOT EXISTS "History_contentType_updatedAt_contentId_idx" ON "History" ("contentType", "updatedAt", "contentId");
