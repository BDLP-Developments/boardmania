-- Photos are files in R2 from now on, with a row here for each. The ones from before stay in `jpeg`.
-- The file's name in R2. NULL for a photo that's still in `jpeg`. A photo that never was has no bytes there.
ALTER TABLE photos ADD COLUMN file TEXT;
-- How many bytes the file has. NULL as long as there's no file.
ALTER TABLE photos ADD COLUMN size INTEGER;
-- To add up the photos that are still in `jpeg` without going through all of them.
CREATE INDEX photos_in_database ON photos (length(jpeg)) WHERE file IS NULL;

-- Files without a photo: ones on their way, and ones to delete because their photo was removed or never got saved.
CREATE TABLE unused_files (
  file TEXT PRIMARY KEY,
  size INTEGER NOT NULL,
  delete_after TEXT NOT NULL, -- In UTC. A file on its way has an hour to get its photo.
  clean_up TEXT -- Which clean-up is deleting it. From then on, no photo can use it.
);

-- One row, so that nobody has to add up every photo to know if there's room for another.
CREATE TABLE photo_totals (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bytes INTEGER NOT NULL, -- Of every file in R2, with or without a photo.
  day TEXT NOT NULL, -- The last day a photo was sent, in UTC.
  uploads INTEGER NOT NULL -- How many were sent that day, by every group together.
);
INSERT INTO photo_totals (id, bytes, day, uploads) VALUES (1, 0, '', 0);
