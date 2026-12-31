-- Smart Reader navigation metadata: additive, shared across PDF resource types.
CREATE TABLE IF NOT EXISTS "PdfNavigationDocument" (
  "id" TEXT NOT NULL,
  "resourceType" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "pdfVersion" TEXT,
  "pageCount" INTEGER NOT NULL DEFAULT 0,
  "engine" TEXT,
  "outline" JSONB,
  "sections" JSONB,
  "detectedHeadings" JSONB,
  "destinations" JSONB,
  "metadata" JSONB,
  "extractedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PdfNavigationDocument_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PdfNavigationDocument_resourceType_resourceId_key" ON "PdfNavigationDocument"("resourceType", "resourceId");
CREATE INDEX IF NOT EXISTS "PdfNavigationDocument_resourceId_idx" ON "PdfNavigationDocument"("resourceId");

CREATE TABLE IF NOT EXISTS "PdfNavigationPage" (
  "id" TEXT NOT NULL,
  "resourceType" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "pageNumber" INTEGER NOT NULL,
  "width" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "height" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "rotation" INTEGER NOT NULL DEFAULT 0,
  "links" JSONB,
  "words" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PdfNavigationPage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PdfNavigationPage_resourceType_resourceId_pageNumber_key" ON "PdfNavigationPage"("resourceType", "resourceId", "pageNumber");
CREATE INDEX IF NOT EXISTS "PdfNavigationPage_resourceId_pageNumber_idx" ON "PdfNavigationPage"("resourceId", "pageNumber");

CREATE TABLE IF NOT EXISTS "PdfSectionMapping" (
  "id" TEXT NOT NULL,
  "resourceType" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "pageStart" INTEGER NOT NULL,
  "pageEnd" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "moduleId" TEXT,
  "topicId" TEXT,
  "conceptId" TEXT,
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PdfSectionMapping_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PdfSectionMapping_resourceType_resourceId_pageStart_idx" ON "PdfSectionMapping"("resourceType", "resourceId", "pageStart");
