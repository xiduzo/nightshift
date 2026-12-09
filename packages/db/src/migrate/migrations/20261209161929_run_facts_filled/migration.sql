CREATE TABLE `run_facts_filled` (
	`version` integer PRIMARY KEY
);
--> statement-breakpoint
CREATE INDEX `run_facts_openParts_idx` ON `run_facts` (`open_parts`);