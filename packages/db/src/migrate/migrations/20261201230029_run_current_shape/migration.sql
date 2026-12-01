-- A run of an older shape goes, with every row of it. The code reads only
-- the current shape: the run names its Device and that Device's name, its
-- worktree comes from its WorktreeCreated event, its start and each item
-- name their inputs, each stop and resume names who did it, and each step of
-- an Agent, a Call or a Decision names its rung. Kept variables and node
-- memory stay: they belong to the flow.
CREATE TEMP TABLE `older_run` AS
SELECT `id` FROM `run`
WHERE `device_id` IS NULL
	OR `device_names` IS NULL
	OR NOT json_valid(`device_names`)
	OR json_type(`device_names`, '$."' || `device_id` || '"') IS NOT 'text'
	OR (
		`worktree_path` <> ''
		AND NOT EXISTS (
			SELECT 1 FROM `event`
			WHERE `event`.`run_id` = `run`.`id` AND `event`.`type` = 'WorktreeCreated'
		)
	)
	OR EXISTS (
		SELECT 1 FROM `event`
		WHERE `event`.`run_id` = `run`.`id`
			AND `event`.`type` IN ('StepStarted', 'StopRequested', 'RunResumed', 'RunStarted', 'ItemStarted')
			AND CASE
				WHEN NOT json_valid(`event`.`payload`) THEN 1
				WHEN `event`.`type` = 'StepStarted' THEN
					json_extract(`event`.`payload`, '$.nodeType') IN ('agent', 'call', 'decision')
					AND json_type(`event`.`payload`, '$.test') IS NULL
					AND json_type(`event`.`payload`, '$.rung') IS NULL
				WHEN `event`.`type` IN ('StopRequested', 'RunResumed') THEN
					json_type(`event`.`payload`, '$.by') IS NULL
				ELSE json_type(`event`.`payload`, '$.inputs') IS NULL
			END
	);--> statement-breakpoint
DELETE FROM `agent_session` WHERE `run_id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DELETE FROM `step` WHERE `run_id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DELETE FROM `event` WHERE `run_id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DELETE FROM `run_command` WHERE `run_id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DELETE FROM `notification_delivery` WHERE `run_id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DELETE FROM `run_lease` WHERE `run_id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DELETE FROM `lg_write` WHERE `thread_id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DELETE FROM `lg_checkpoint` WHERE `thread_id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DELETE FROM `run` WHERE `id` IN (SELECT `id` FROM `older_run`);--> statement-breakpoint
DROP TABLE `older_run`;
