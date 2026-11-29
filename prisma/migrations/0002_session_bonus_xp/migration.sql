-- AlterTable
ALTER TABLE "StudySession" ADD COLUMN     "bonusXp" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "StudySession_endedAt_idx" ON "StudySession"("endedAt");

-- Backfill: sessões já gravadas guardavam só o total. A parte de bônus é o total menos o XP base
-- (round(minutos × multiplicador da nota), docs/05-gamificacao.md). Os produtos nunca terminam
-- em .5, então ROUND do Postgres e Math.round do app dão o mesmo valor.
UPDATE "StudySession"
SET "bonusXp" = GREATEST(
  "xp" - ROUND("minutes" * (CASE "rating" WHEN 1 THEN 0.6 WHEN 2 THEN 0.8 WHEN 3 THEN 1.0 WHEN 4 THEN 1.2 ELSE 1.4 END))::int,
  0
);
