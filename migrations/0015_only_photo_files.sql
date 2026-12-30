-- Every photo is a file in R2 now, so `jpeg` can go.
-- First makes sure that it's empty. If it isn't, this stops with the words below, and nothing has changed.
CREATE TABLE photo_check (
  left_over INTEGER CONSTRAINT "Some photos are still in the database. The README says how to move them, under Old photos." CHECK (left_over = 0)
);
INSERT INTO photo_check SELECT COUNT(*) FROM photos WHERE file IS NULL OR length(jpeg) > 0;
DROP TABLE photo_check;

DROP INDEX photos_in_database;
ALTER TABLE photos DROP COLUMN jpeg;
