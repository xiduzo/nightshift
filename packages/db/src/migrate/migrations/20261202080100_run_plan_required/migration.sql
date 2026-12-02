-- Every step names the Device it runs on. A run with a step that names none
-- goes, with every row of it. Then the run names its Device and their names,
-- each step its Device, and the run has no placements column.
CREATE TEMP TABLE `deviceless_run` AS
SELECT `id` FROM `run`
WHERE EXISTS (
		SELECT 1 FROM `step`
		WHERE `step`.`run_id` = `run`.`id` AND `step`.`device_id` IS NULL
	)
	OR EXISTS (
		SELECT 1 FROM `event`
		WHERE `event`.`run_id` = `run`.`id`
			AND `event`.`type` = 'StepStarted'
			AND CASE
				WHEN NOT json_valid(`event`.`payload`) THEN 1
				ELSE json_type(`event`.`payload`, '$.deviceId') IS NOT 'text'
			END
	);--> statement-breakpoint
DELETE FROM `agent_session` WHERE `run_id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DELETE FROM `step` WHERE `run_id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DELETE FROM `event` WHERE `run_id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DELETE FROM `run_command` WHERE `run_id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DELETE FROM `notification_delivery` WHERE `run_id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DELETE FROM `run_lease` WHERE `run_id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DELETE FROM `lg_write` WHERE `thread_id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DELETE FROM `lg_checkpoint` WHERE `thread_id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DELETE FROM `run` WHERE `id` IN (SELECT `id` FROM `deviceless_run`);--> statement-breakpoint
DROP TABLE `deviceless_run`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_run` (
	`id` text PRIMARY KEY,
	`space_id` text NOT NULL,
	`project_id` text NOT NULL,
	`flow_name` text,
	`flow` text NOT NULL,
	`body_flows` text DEFAULT '{}' NOT NULL,
	`flow_revision` text,
	`body_flow_revisions` text DEFAULT '{}' NOT NULL,
	`title` text NOT NULL,
	`worktree_path` text NOT NULL,
	`branch` text NOT NULL,
	`base_ref` text NOT NULL,
	`walker_id` text NOT NULL,
	`device_id` text NOT NULL,
	`device_names` text NOT NULL,
	`fallbacks` text,
	`started_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_run_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_run`(`id`, `space_id`, `project_id`, `flow_name`, `flow`, `body_flows`, `flow_revision`, `body_flow_revisions`, `title`, `worktree_path`, `branch`, `base_ref`, `walker_id`, `device_id`, `device_names`, `fallbacks`, `started_by`, `created_at`) SELECT `id`, `space_id`, `project_id`, `flow_name`, `flow`, `body_flows`, `flow_revision`, `body_flow_revisions`, `title`, `worktree_path`, `branch`, `base_ref`, `walker_id`, `device_id`, `device_names`, `fallbacks`, `started_by`, `created_at` FROM `run`;--> statement-breakpoint
DROP TABLE `run`;--> statement-breakpoint
ALTER TABLE `__new_run` RENAME TO `run`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_step` (
	`id` text PRIMARY KEY,
	`space_id` text NOT NULL,
	`run_id` text NOT NULL,
	`node_id` text NOT NULL,
	`node_type` text NOT NULL,
	`visit` integer NOT NULL,
	`transcript_path` text NOT NULL,
	`device_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_step_run_id_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `run`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_step`(`id`, `space_id`, `run_id`, `node_id`, `node_type`, `visit`, `transcript_path`, `device_id`, `created_at`) SELECT `id`, `space_id`, `run_id`, `node_id`, `node_type`, `visit`, `transcript_path`, `device_id`, `created_at` FROM `step`;--> statement-breakpoint
DROP TABLE `step`;--> statement-breakpoint
ALTER TABLE `__new_step` RENAME TO `step`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `run_projectId_idx` ON `run` (`project_id`);--> statement-breakpoint
CREATE INDEX `run_spaceId_idx` ON `run` (`space_id`);--> statement-breakpoint
CREATE INDEX `step_runId_idx` ON `step` (`run_id`);