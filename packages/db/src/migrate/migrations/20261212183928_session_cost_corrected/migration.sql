CREATE TABLE `session_cost_corrected` (
	`id` integer PRIMARY KEY,
	`through` integer NOT NULL,
	`corrected_at` integer
);
--> statement-breakpoint
INSERT INTO `session_cost_corrected` (`id`, `through`)
SELECT 1, coalesce(max(`seq`), 0) FROM `event`;
