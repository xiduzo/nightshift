-- The merge no longer moves Projects that a done merge left behind. Their
-- data goes with the column that held it.
ALTER TABLE `space_merge` DROP COLUMN `late`;
