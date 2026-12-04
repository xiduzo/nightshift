ALTER TABLE `run_facts` ADD `change_seq` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `run_facts_changeSeq_idx` ON `run_facts` (`change_seq`);--> statement-breakpoint
DROP INDEX IF EXISTS `run_projectId_createdAt_id_idx`;--> statement-breakpoint
CREATE INDEX `run_projectId_createdAt_id_idx` ON `run` (`project_id`,`created_at`,`id`,`space_id`,`flow_name`,`title`,`worktree_path`,`branch`,`base_ref`,`walker_id`,`device_id`,`started_by`);--> statement-breakpoint
DROP INDEX IF EXISTS `run_spaceId_createdAt_id_idx`;--> statement-breakpoint
CREATE INDEX `run_spaceId_createdAt_id_idx` ON `run` (`space_id`,`created_at`,`id`,`project_id`,`flow_name`,`title`,`worktree_path`,`branch`,`base_ref`,`walker_id`,`device_id`,`started_by`);
