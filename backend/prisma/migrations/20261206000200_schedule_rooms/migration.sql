CREATE TABLE "rooms" (
    "id" SERIAL PRIMARY KEY,
    "name" VARCHAR(100) NOT NULL
);
CREATE UNIQUE INDEX "rooms_name_key" ON "rooms"("name");

ALTER TABLE "schedules" ADD COLUMN "roomId" INTEGER REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lessons" ADD COLUMN "roomId" INTEGER REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "schedules_roomId_weekday_idx" ON "schedules"("roomId", "weekday");
CREATE INDEX "lessons_roomId_lessonDate_idx" ON "lessons"("roomId", "lessonDate");
