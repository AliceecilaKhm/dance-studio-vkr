ALTER TABLE lessons ADD COLUMN "seriesId" UUID;
CREATE TABLE lesson_invitations (
  "lessonId" INTEGER NOT NULL REFERENCES lessons(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "sourceId" INTEGER NOT NULL REFERENCES subscriptions(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  PRIMARY KEY ("lessonId","sourceId")
);
CREATE INDEX "lesson_invitations_sourceId_idx" ON lesson_invitations ("sourceId");
ALTER TABLE lessons DROP CONSTRAINT lessons_participant_check,
 ADD CONSTRAINT lessons_participant_check CHECK (
  (type='GROUP' AND "groupId" IS NOT NULL AND "subscriptionId" IS NULL)
  OR (type='INDIVIDUAL' AND "groupId" IS NULL AND ("subscriptionId" IS NOT NULL OR "seriesId" IS NOT NULL))
  OR (type='ONE_TIME' AND "groupId" IS NULL AND "subscriptionId" IS NULL AND "scheduleId" IS NULL)
 );
UPDATE tariffs SET "lessonCount"=NULL WHERE type='MONTHLY_GROUP' AND "lessonCount" IS NOT NULL;
ALTER TABLE tariffs ADD CONSTRAINT tariffs_monthly_no_count CHECK (type<>'MONTHLY_GROUP' OR "lessonCount" IS NULL);
ALTER TABLE schedules ADD COLUMN "startsOn" DATE;
UPDATE schedules s SET "startsOn" = LEAST(
  (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Moscow')::date,
  (SELECT min(l."originalDate") FROM lessons l WHERE l."scheduleId" = s.id)
);
ALTER TABLE schedules ALTER COLUMN "startsOn" SET DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Moscow')::date);
ALTER TABLE schedules ALTER COLUMN "startsOn" SET NOT NULL;
