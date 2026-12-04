DROP INDEX IF EXISTS `run_projectId_idx`;--> statement-breakpoint
DROP INDEX IF EXISTS `run_spaceId_idx`;--> statement-breakpoint
CREATE INDEX `run_command_open_walkerId_idx` ON `run_command` (`walker_id`,`created_at`) WHERE "run_command"."done_at" is null;--> statement-breakpoint
CREATE INDEX `run_command_open_spaceId_idx` ON `run_command` (`space_id`,`created_at`) WHERE "run_command"."done_at" is null;--> statement-breakpoint
CREATE INDEX `notification_delivery_runId_idx` ON `notification_delivery` (`run_id`);--> statement-breakpoint
CREATE INDEX `event_type_seq_idx` ON `event` (`type`,`seq`);--> statement-breakpoint
CREATE INDEX `event_stepId_idx` ON `event` (`step_id`);--> statement-breakpoint
CREATE INDEX `run_projectId_createdAt_id_idx` ON `run` (`project_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `run_spaceId_createdAt_id_idx` ON `run` (`space_id`,`created_at`,`id`);