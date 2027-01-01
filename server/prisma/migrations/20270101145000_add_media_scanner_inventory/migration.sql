-- CreateEnum
CREATE TYPE "media_import_status" AS ENUM ('completed', 'failed');

-- CreateTable
CREATE TABLE "media_imports" (
    "id" SERIAL NOT NULL,
    "project_location_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "source_scan_id" CHAR(36) NOT NULL,
    "status" "media_import_status" NOT NULL DEFAULT 'completed',
    "total_files" INTEGER NOT NULL DEFAULT 0,
    "new_files" INTEGER NOT NULL DEFAULT 0,
    "existing_files" INTEGER NOT NULL DEFAULT 0,
    "possible_duplicates" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_files" (
    "id" SERIAL NOT NULL,
    "project_location_id" INTEGER NOT NULL,
    "relative_path" TEXT NOT NULL,
    "relative_path_hash" CHAR(64) NOT NULL,
    "filename" VARCHAR(255) NOT NULL,
    "extension" VARCHAR(20) NOT NULL DEFAULT '',
    "category" VARCHAR(20) NOT NULL,
    "size" BIGINT NOT NULL,
    "file_modified_at" TIMESTAMPTZ(0),
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "media_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "media_imports_user_id_created_at_idx" ON "media_imports"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "media_imports_project_location_id_created_at_idx" ON "media_imports"("project_location_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "unique_location_scan_import" ON "media_imports"("project_location_id", "source_scan_id");

-- CreateIndex
CREATE INDEX "media_files_filename_size_idx" ON "media_files"("filename", "size");

-- CreateIndex
CREATE INDEX "media_files_project_location_id_category_idx" ON "media_files"("project_location_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "unique_media_path_per_location" ON "media_files"("project_location_id", "relative_path_hash");

-- AddForeignKey
ALTER TABLE "media_imports" ADD CONSTRAINT "media_imports_project_location_id_fkey" FOREIGN KEY ("project_location_id") REFERENCES "project_locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_imports" ADD CONSTRAINT "media_imports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_project_location_id_fkey" FOREIGN KEY ("project_location_id") REFERENCES "project_locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
