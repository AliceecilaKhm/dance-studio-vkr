ALTER TABLE users ADD COLUMN "firstName" TEXT, ADD COLUMN "lastName" TEXT, ADD COLUMN "middleName" TEXT, ADD COLUMN phone TEXT;
CREATE TABLE lesson_notes ("accountId" INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE, occurrence TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY ("accountId", occurrence));
