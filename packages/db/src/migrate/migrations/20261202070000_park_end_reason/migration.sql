-- A park in a checkpoint names why the run ended. The checkpoints of a run
-- that hold a park without that code go. The run stays: it resumes from its log.
CREATE TEMP TABLE `older_park` AS
SELECT DISTINCT `thread_id` AS `id` FROM `lg_checkpoint`
WHERE coalesce(json_valid(CAST(`checkpoint` AS TEXT)), 0) = 1
	AND EXISTS (
		SELECT 1 FROM json_each(CAST(`checkpoint` AS TEXT), '$.channel_values.pending') AS `held`
		WHERE `held`.`type` = 'object'
			AND json_extract(`held`.`value`, '$.kind') = 'parked'
			AND json_type(`held`.`value`, '$.endReason') IS NULL
	)
UNION
SELECT DISTINCT `thread_id` FROM `lg_write`
WHERE `channel` IN ('__interrupt__', 'pending')
	AND coalesce(json_valid(CAST(`value` AS TEXT)), 0) = 1
	AND (
		(
			json_extract(CAST(`value` AS TEXT), '$.kind') = 'parked'
			AND json_type(CAST(`value` AS TEXT), '$.endReason') IS NULL
		)
		OR EXISTS (
			SELECT 1 FROM json_each(CAST(`lg_write`.`value` AS TEXT)) AS `item`
			WHERE `item`.`type` = 'object'
				AND (
					(
						json_extract(`item`.`value`, '$.kind') = 'parked'
						AND json_type(`item`.`value`, '$.endReason') IS NULL
					)
					OR (
						json_extract(`item`.`value`, '$.value.kind') = 'parked'
						AND json_type(`item`.`value`, '$.value.endReason') IS NULL
					)
				)
		)
	);--> statement-breakpoint
DELETE FROM `lg_write` WHERE `thread_id` IN (SELECT `id` FROM `older_park`);--> statement-breakpoint
DELETE FROM `lg_checkpoint` WHERE `thread_id` IN (SELECT `id` FROM `older_park`);--> statement-breakpoint
DROP TABLE `older_park`;
