CREATE TABLE `ydoc_update` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`name` text NOT NULL,
	`update` blob NOT NULL,
	CONSTRAINT `fk_ydoc_update_name_ydoc_name_fk` FOREIGN KEY (`name`) REFERENCES `ydoc`(`name`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `ydoc_update_name_idx` ON `ydoc_update` (`name`);