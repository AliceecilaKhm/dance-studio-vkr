BEGIN;
-- CreateEnum
CREATE TYPE "TariffType" AS ENUM ('MONTHLY_GROUP', 'INDIVIDUAL', 'ONE_TIME');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LessonType" AS ENUM ('GROUP', 'INDIVIDUAL');

-- CreateEnum
CREATE TYPE "LessonStatus" AS ENUM ('PLANNED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "tariffs" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "type" "TariffType" NOT NULL,
    "groupId" INTEGER,
    "price" DECIMAL(12,2) NOT NULL,
    "lessonCount" INTEGER,
    "durationDays" INTEGER,

    CONSTRAINT "tariffs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" SERIAL NOT NULL,
    "childId" INTEGER NOT NULL,
    "tariffId" INTEGER NOT NULL,
    "trainerId" INTEGER,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "billingMonth" DATE,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "finalPrice" DECIMAL(12,2) NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lessons" (
    "id" SERIAL NOT NULL,
    "type" "LessonType" NOT NULL,
    "groupId" INTEGER,
    "subscriptionId" INTEGER,
    "trainerId" INTEGER NOT NULL,
    "scheduleId" INTEGER,
    "originalDate" DATE,
    "lessonDate" DATE NOT NULL,
    "startTime" TIME(0) NOT NULL,
    "endTime" TIME(0) NOT NULL,
    "status" "LessonStatus" NOT NULL DEFAULT 'PLANNED',

    CONSTRAINT "lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance" (
    "id" SERIAL NOT NULL,
    "lessonId" INTEGER NOT NULL,
    "childId" INTEGER NOT NULL,
    "isPresent" BOOLEAN NOT NULL,
    "absenceReason" TEXT,

    CONSTRAINT "attendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tariffs_groupId_idx" ON "tariffs"("groupId");

-- CreateIndex
CREATE INDEX "subscriptions_tariffId_idx" ON "subscriptions"("tariffId");

-- CreateIndex
CREATE INDEX "subscriptions_trainerId_idx" ON "subscriptions"("trainerId");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_childId_billingMonth_key" ON "subscriptions"("childId", "billingMonth");

-- CreateIndex
CREATE INDEX "lessons_lessonDate_startTime_idx" ON "lessons"("lessonDate", "startTime");

-- CreateIndex
CREATE INDEX "lessons_groupId_lessonDate_idx" ON "lessons"("groupId", "lessonDate");

-- CreateIndex
CREATE INDEX "lessons_trainerId_lessonDate_idx" ON "lessons"("trainerId", "lessonDate");

-- CreateIndex
CREATE INDEX "lessons_subscriptionId_idx" ON "lessons"("subscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "lessons_scheduleId_originalDate_key" ON "lessons"("scheduleId", "originalDate");

-- CreateIndex
CREATE INDEX "attendance_childId_idx" ON "attendance"("childId");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_lessonId_childId_key" ON "attendance"("lessonId", "childId");

-- AddForeignKey
ALTER TABLE "tariffs" ADD CONSTRAINT "tariffs_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_childId_fkey" FOREIGN KEY ("childId") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tariffId_fkey" FOREIGN KEY ("tariffId") REFERENCES "tariffs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_childId_fkey" FOREIGN KEY ("childId") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Business rules spanning multiple columns are kept in the migration.
ALTER TABLE "lessons"
    ADD CONSTRAINT "lessons_participant_check" CHECK (
        ("type" = 'GROUP' AND "groupId" IS NOT NULL AND "subscriptionId" IS NULL)
        OR ("type" = 'INDIVIDUAL' AND "groupId" IS NULL AND "subscriptionId" IS NOT NULL)
    ),
    ADD CONSTRAINT "lessons_time_check" CHECK ("endTime" > "startTime"),
    ADD CONSTRAINT "lessons_source_check" CHECK (
        ("scheduleId" IS NULL OR "originalDate" IS NOT NULL)
        AND ("originalDate" IS NULL OR "type" = 'GROUP')
    );

ALTER TABLE "subscriptions"
    ADD CONSTRAINT "subscriptions_dates_check" CHECK ("endDate" >= "startDate"),
    ADD CONSTRAINT "subscriptions_billing_month_check" CHECK (EXTRACT(DAY FROM "billingMonth") = 1),
    ADD CONSTRAINT "subscriptions_amounts_check" CHECK ("discountAmount" >= 0 AND "finalPrice" >= 0);

ALTER TABLE "tariffs"
    ADD CONSTRAINT "tariffs_values_check" CHECK (
        "price" >= 0 AND "lessonCount" > 0 AND "durationDays" > 0
    );

ALTER TABLE "attendance"
    ADD CONSTRAINT "attendance_reason_check" CHECK (NOT "isPresent" OR "absenceReason" IS NULL);
COMMIT;
