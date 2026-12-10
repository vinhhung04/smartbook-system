-- "Ngừng nhập": a title that can no longer be bought (out of print, no supplier carries it)
-- stays in the catalog and keeps lending, but cannot be ordered again.
ALTER TABLE "books" ADD COLUMN "purchasing_stopped_at" TIMESTAMPTZ(6);
ALTER TABLE "books" ADD COLUMN "purchasing_stop_reason" VARCHAR(500);
