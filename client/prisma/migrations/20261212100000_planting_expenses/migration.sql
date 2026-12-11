-- What a farmer spent on a planting, for profit in Reports.
CREATE TABLE "PlantingExpense" (
    "id" SERIAL NOT NULL,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "spentOn" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "plantingId" INTEGER NOT NULL,

    CONSTRAINT "PlantingExpense_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlantingExpense_plantingId_idx" ON "PlantingExpense"("plantingId");
CREATE INDEX "PlantingExpense_spentOn_idx" ON "PlantingExpense"("spentOn");

ALTER TABLE "PlantingExpense" ADD CONSTRAINT "PlantingExpense_plantingId_fkey" FOREIGN KEY ("plantingId") REFERENCES "Planting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
