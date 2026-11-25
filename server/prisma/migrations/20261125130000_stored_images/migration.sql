-- CreateTable
CREATE TABLE "StoredImage" (
    "path" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "postId" TEXT,
    "mediaId" TEXT,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredImage_pkey" PRIMARY KEY ("path")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoredImage_postId_key" ON "StoredImage"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "StoredImage_mediaId_key" ON "StoredImage"("mediaId");

-- CreateIndex
CREATE INDEX "StoredImage_businessId_idx" ON "StoredImage"("businessId");

-- AddForeignKey
ALTER TABLE "StoredImage" ADD CONSTRAINT "StoredImage_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoredImage" ADD CONSTRAINT "StoredImage_postId_fkey" FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoredImage" ADD CONSTRAINT "StoredImage_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "GoogleMedia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

