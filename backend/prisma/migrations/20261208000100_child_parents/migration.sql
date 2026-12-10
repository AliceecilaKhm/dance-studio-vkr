CREATE TABLE "parents" (
  "id" SERIAL PRIMARY KEY,
  "lastName" TEXT NOT NULL,
  "firstName" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "messenger" TEXT
);

CREATE TABLE "child_parents" (
  "childId" INTEGER NOT NULL REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "parentId" INTEGER NOT NULL REFERENCES "parents"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  PRIMARY KEY ("childId", "parentId")
);
CREATE INDEX "child_parents_parentId_idx" ON "child_parents"("parentId");
