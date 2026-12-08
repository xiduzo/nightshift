CREATE TABLE `session_spend` (
	`session_id` text PRIMARY KEY,
	`space_id` text NOT NULL,
	`run_id` text NOT NULL,
	`step_id` text NOT NULL,
	`walker_id` text NOT NULL,
	`spent` text NOT NULL,
	`at` integer NOT NULL
);
