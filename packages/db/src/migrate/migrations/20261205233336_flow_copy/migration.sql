-- Each distinct flow copy of a run is stored once in flow_copy, keyed by the
-- SHA3-256 of its text. A run keeps the keys of its flow and of its called
-- flows. The text moves: no flow is lost. agent_session keeps no prompt: the
-- SessionStarted event of each session holds it.
CREATE TABLE `flow_copy` (
	`hash` text PRIMARY KEY,
	`json` text NOT NULL
);
--> statement-breakpoint
CREATE TEMP TABLE `run_flow_hash` AS
SELECT `id`, lower(hex(sha3(`flow`))) AS `flow_hash`, lower(hex(sha3(`body_flows`))) AS `body_flows_hash`
FROM `run`;--> statement-breakpoint
INSERT OR IGNORE INTO `flow_copy` (`hash`, `json`)
SELECT `run_flow_hash`.`flow_hash`, `run`.`flow`
FROM `run_flow_hash` JOIN `run` ON `run`.`id` = `run_flow_hash`.`id`;--> statement-breakpoint
INSERT OR IGNORE INTO `flow_copy` (`hash`, `json`)
SELECT `run_flow_hash`.`body_flows_hash`, `run`.`body_flows`
FROM `run_flow_hash` JOIN `run` ON `run`.`id` = `run_flow_hash`.`id`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_run` (
	`id` text PRIMARY KEY,
	`space_id` text NOT NULL,
	`project_id` text NOT NULL,
	`flow_name` text,
	`flow_hash` text NOT NULL,
	`body_flows_hash` text NOT NULL,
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
	CONSTRAINT `fk_run_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`),
	CONSTRAINT `fk_run_flow_hash_flow_copy_hash_fk` FOREIGN KEY (`flow_hash`) REFERENCES `flow_copy`(`hash`),
	CONSTRAINT `fk_run_body_flows_hash_flow_copy_hash_fk` FOREIGN KEY (`body_flows_hash`) REFERENCES `flow_copy`(`hash`)
);
--> statement-breakpoint
INSERT INTO `__new_run` (`id`, `space_id`, `project_id`, `flow_name`, `flow_hash`, `body_flows_hash`, `flow_revision`, `body_flow_revisions`, `title`, `worktree_path`, `branch`, `base_ref`, `walker_id`, `device_id`, `device_names`, `fallbacks`, `started_by`, `created_at`)
SELECT `run`.`id`, `space_id`, `project_id`, `flow_name`, `run_flow_hash`.`flow_hash`, `run_flow_hash`.`body_flows_hash`, `flow_revision`, `body_flow_revisions`, `title`, `worktree_path`, `branch`, `base_ref`, `walker_id`, `device_id`, `device_names`, `fallbacks`, `started_by`, `created_at`
FROM `run` JOIN `run_flow_hash` ON `run_flow_hash`.`id` = `run`.`id`;--> statement-breakpoint
DROP TABLE `run`;--> statement-breakpoint
ALTER TABLE `__new_run` RENAME TO `run`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
DROP TABLE `run_flow_hash`;--> statement-breakpoint
CREATE INDEX `run_projectId_createdAt_id_idx` ON `run` (`project_id`,`created_at`,`id`,`space_id`,`flow_name`,`title`,`worktree_path`,`branch`,`base_ref`,`walker_id`,`device_id`,`started_by`);--> statement-breakpoint
CREATE INDEX `run_spaceId_createdAt_id_idx` ON `run` (`space_id`,`created_at`,`id`,`project_id`,`flow_name`,`title`,`worktree_path`,`branch`,`base_ref`,`walker_id`,`device_id`,`started_by`);--> statement-breakpoint
ALTER TABLE `agent_session` DROP COLUMN `prompt`;
