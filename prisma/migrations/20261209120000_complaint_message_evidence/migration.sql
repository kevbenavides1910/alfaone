-- Additive evidence fields for complaint message bodies (idempotent).
ALTER TABLE "complaint_messages" ADD COLUMN IF NOT EXISTS "bodyPreview" TEXT;
ALTER TABLE "complaint_messages" ADD COLUMN IF NOT EXISTS "bodyText" TEXT;
