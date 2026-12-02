-- The settings of a person are read only in their current shape: every
-- screen and every push urgency named, quiet hours with both ends or none.
-- A row of another shape goes. That person gets the defaults. The table
-- keeps no default for the screens and the urgencies: a write names them.
CREATE TEMP TABLE `older_settings` AS
SELECT `person_id` AS `id` FROM `notification_settings`
WHERE CASE
		WHEN NOT json_valid(`screens`) OR NOT json_valid(`push_urgencies`) THEN 1
		WHEN json_type(`screens`) IS NOT 'object' THEN 1
		WHEN json_type(`push_urgencies`) IS NOT 'array' THEN 1
		ELSE coalesce(json_type(`screens`, '$.web'), '') NOT IN ('true', 'false')
			OR coalesce(json_type(`screens`, '$.expo'), '') NOT IN ('true', 'false')
			OR coalesce(json_type(`screens`, '$.desktop'), '') NOT IN ('true', 'false')
			OR EXISTS (
				SELECT 1 FROM json_each(`push_urgencies`) AS `urgency`
				WHERE `urgency`.`type` IS NOT 'text'
					OR `urgency`.`value` NOT IN ('now', 'today', 'later')
			)
	END
	OR (`quiet_start` IS NULL) <> (`quiet_end` IS NULL);--> statement-breakpoint
DELETE FROM `notification_settings` WHERE `person_id` IN (SELECT `id` FROM `older_settings`);--> statement-breakpoint
DROP TABLE `older_settings`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_notification_settings` (
	`person_id` text PRIMARY KEY,
	`gate_opened` integer DEFAULT true NOT NULL,
	`run_finished` integer DEFAULT true NOT NULL,
	`run_failed` integer DEFAULT true NOT NULL,
	`device_wait` integer DEFAULT true NOT NULL,
	`quiet_start` text,
	`quiet_end` text,
	`time_zone` text DEFAULT 'UTC' NOT NULL,
	`screens` text NOT NULL,
	`hold_minutes` integer DEFAULT 3 NOT NULL,
	`push_urgencies` text NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_notification_settings`(`person_id`, `gate_opened`, `run_finished`, `run_failed`, `device_wait`, `quiet_start`, `quiet_end`, `time_zone`, `screens`, `hold_minutes`, `push_urgencies`, `updated_at`) SELECT `person_id`, `gate_opened`, `run_finished`, `run_failed`, `device_wait`, `quiet_start`, `quiet_end`, `time_zone`, `screens`, `hold_minutes`, `push_urgencies`, `updated_at` FROM `notification_settings`;--> statement-breakpoint
DROP TABLE `notification_settings`;--> statement-breakpoint
ALTER TABLE `__new_notification_settings` RENAME TO `notification_settings`;--> statement-breakpoint
PRAGMA foreign_keys=ON;