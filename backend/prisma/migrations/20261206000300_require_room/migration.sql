-- Preserve existing records until the studio assigns their actual rooms.
-- These checks apply to every new or updated row.
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_require_room" CHECK ("roomId" IS NOT NULL) NOT VALID;
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_require_room" CHECK ("roomId" IS NOT NULL) NOT VALID;
