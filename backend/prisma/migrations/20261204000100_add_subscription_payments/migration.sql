BEGIN;
ALTER TABLE "tariffs" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX "tariffs_one_active_monthly_per_group"
  ON "tariffs" ("groupId") WHERE "type" = 'MONTHLY_GROUP' AND "isActive";
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'TRANSFER');
CREATE TABLE "payments" (
  "id" SERIAL PRIMARY KEY,
  "subscriptionId" INTEGER NOT NULL REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0),
  "paymentDate" DATE NOT NULL,
  "method" "PaymentMethod" NOT NULL,
  "note" TEXT,
  "requestId" UUID NOT NULL
);
CREATE UNIQUE INDEX "payments_subscriptionId_requestId_key" ON "payments" ("subscriptionId","requestId");
COMMIT;
