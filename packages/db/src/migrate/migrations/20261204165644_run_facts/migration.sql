CREATE TABLE `run_facts` (
	`run_id` text PRIMARY KEY,
	`version` integer NOT NULL,
	`status` text NOT NULL,
	`last_at` integer,
	`wake_at` integer,
	`test` integer NOT NULL,
	`facts` text NOT NULL,
	CONSTRAINT `fk_run_facts_run_id_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `run`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `run_facts_status_idx` ON `run_facts` (`status`);