ALTER TYPE "LessonType" ADD VALUE 'ONE_TIME';
ALTER TABLE tariffs ADD COLUMN "trainerId" INTEGER REFERENCES trainers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD CONSTRAINT tariffs_personal_type CHECK ("trainerId" IS NULL OR type <> 'MONTHLY_GROUP');
CREATE INDEX "tariffs_trainerId_idx" ON tariffs ("trainerId");

ALTER TABLE lessons DROP CONSTRAINT lessons_participant_check,
  ADD CONSTRAINT lessons_participant_check CHECK (
    (type = 'GROUP' AND "groupId" IS NOT NULL AND "subscriptionId" IS NULL)
    OR (type = 'INDIVIDUAL' AND "groupId" IS NULL AND "subscriptionId" IS NOT NULL)
    OR (type::text = 'ONE_TIME' AND "groupId" IS NULL AND "subscriptionId" IS NULL AND "scheduleId" IS NULL)
  );
CREATE TABLE lesson_bookings (
  "lessonId" INTEGER NOT NULL REFERENCES lessons(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "subscriptionId" INTEGER NOT NULL REFERENCES subscriptions(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  PRIMARY KEY ("lessonId","subscriptionId")
);
CREATE INDEX "lesson_bookings_subscriptionId_idx" ON lesson_bookings ("subscriptionId");
INSERT INTO lesson_bookings SELECT id, "subscriptionId" FROM lessons WHERE "subscriptionId" IS NOT NULL;
INSERT INTO lesson_bookings
SELECT l.id, s.id FROM lessons l JOIN tariffs t ON t."groupId" = l."groupId" AND t.type = 'MONTHLY_GROUP'
JOIN subscriptions s ON s."tariffId" = t.id AND l."lessonDate" BETWEEN s."startDate" AND s."endDate"
WHERE l.status = 'COMPLETED' AND s.status <> 'CANCELLED';
