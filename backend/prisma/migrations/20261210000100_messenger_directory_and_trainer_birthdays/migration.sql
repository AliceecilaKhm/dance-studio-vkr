CREATE TABLE "messengers" (
    "id" SERIAL PRIMARY KEY,
    "name" VARCHAR(80) NOT NULL CHECK (length(trim("name")) > 0)
);

CREATE UNIQUE INDEX "messengers_name_normalized_key" ON "messengers" (lower(trim("name")));
ALTER TABLE "parents" ADD COLUMN "messengerId" INTEGER REFERENCES "messengers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainers" ADD COLUMN "birthDate" DATE;
