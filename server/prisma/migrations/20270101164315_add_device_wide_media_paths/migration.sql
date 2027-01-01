-- Add the physical storage-device reference.
ALTER TABLE "media_files"
ADD COLUMN "storage_device_id" INTEGER;

-- Backfill existing inventory from its registered project location.
UPDATE "media_files" AS mf
SET "storage_device_id" = pl."storage_device_id"
FROM "project_locations" AS pl
WHERE mf."project_location_id" = pl."id";

-- Ensure every existing media record was successfully associated.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "media_files"
    WHERE "storage_device_id" IS NULL
  ) THEN
    RAISE EXCEPTION
      'Migration stopped: some media files could not be associated with a storage device.';
  END IF;
END $$;

-- Do not silently discard records if paths collide across projects
-- on the same physical storage device.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "media_files"
    GROUP BY "storage_device_id", "relative_path_hash"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Migration stopped: duplicate media paths exist on the same storage device. Resolve these records before migrating.';
  END IF;
END $$;

ALTER TABLE "media_files"
ALTER COLUMN "storage_device_id" SET NOT NULL;

-- Replace project-location-scoped uniqueness with device-wide uniqueness.
DROP INDEX IF EXISTS "unique_media_path_per_location";

CREATE UNIQUE INDEX "unique_media_path_per_device"
ON "media_files"("storage_device_id", "relative_path_hash");

-- Prevent deleting a storage device while its media inventory references it.
ALTER TABLE "media_files"
ADD CONSTRAINT "media_files_storage_device_id_fkey"
FOREIGN KEY ("storage_device_id")
REFERENCES "storage_devices"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;