-- "Báo khi có sách" per branch: warehouse_id NULL = any branch (the existing alerts),
-- otherwise only that branch. One alert per reader, book and branch; NULLS NOT DISTINCT
-- keeps a single book-wide alert per reader and book (PostgreSQL 15+).
SET lock_timeout = '5s';
SET statement_timeout = '30s';
ALTER TABLE "availability_alerts" ADD COLUMN "warehouse_id" UUID;
DROP INDEX "uniq_availability_alerts_customer_book";
CREATE UNIQUE INDEX "uniq_availability_alerts_customer_book_branch"
  ON "availability_alerts"("customer_id", "book_id", "warehouse_id") NULLS NOT DISTINCT;
RESET lock_timeout;
RESET statement_timeout;
