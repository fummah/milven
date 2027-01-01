-- Extracted Milven Slides hyperlink, contents and text-coordinate metadata.
CREATE TABLE IF NOT EXISTS "PresentationNavigation" (
  "id" TEXT NOT NULL,
  "presentationId" TEXT NOT NULL,
  "renderVersion" TEXT,
  "slideCount" INTEGER NOT NULL DEFAULT 0,
  "engine" TEXT,
  "contents" JSONB,
  "sections" JSONB,
  "metadata" JSONB,
  "extractedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PresentationNavigation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PresentationNavigation_presentationId_key" ON "PresentationNavigation"("presentationId");
CREATE INDEX IF NOT EXISTS "PresentationNavigation_presentationId_idx" ON "PresentationNavigation"("presentationId");

CREATE TABLE IF NOT EXISTS "PresentationSlideNavigation" (
  "id" TEXT NOT NULL,
  "presentationId" TEXT NOT NULL,
  "slideNumber" INTEGER NOT NULL,
  "width" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "height" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "links" JSONB,
  "words" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PresentationSlideNavigation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PresentationSlideNavigation_presentationId_slideNumber_key" ON "PresentationSlideNavigation"("presentationId", "slideNumber");
CREATE INDEX IF NOT EXISTS "PresentationSlideNavigation_presentationId_slideNumber_idx" ON "PresentationSlideNavigation"("presentationId", "slideNumber");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PresentationNavigation_presentationId_fkey') THEN
    ALTER TABLE "PresentationNavigation" ADD CONSTRAINT "PresentationNavigation_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "Presentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PresentationSlideNavigation_presentationId_fkey') THEN
    ALTER TABLE "PresentationSlideNavigation" ADD CONSTRAINT "PresentationSlideNavigation_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "Presentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
