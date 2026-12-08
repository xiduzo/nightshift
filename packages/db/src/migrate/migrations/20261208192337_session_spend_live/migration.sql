CREATE TABLE `walker_top` (
	`walker_id` text PRIMARY KEY,
	`walker_seq` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `walker_top` (`walker_id`, `walker_seq`)
SELECT `walker_id`, max(`walker_seq`) FROM `event` WHERE `type` = 'SessionUsage' GROUP BY `walker_id`;--> statement-breakpoint
CREATE TEMP TABLE `last_spend` (
	`session_id` text PRIMARY KEY,
	`payload` text NOT NULL
);--> statement-breakpoint
INSERT INTO `last_spend` (`session_id`, `payload`)
SELECT `event`.`session_id`, `event`.`payload`
FROM `event`
JOIN (SELECT max(`seq`) AS `seq` FROM `event` WHERE `type` = 'SessionUsage' AND `session_id` IS NOT NULL GROUP BY `session_id`) AS `latest` ON `latest`.`seq` = `event`.`seq`
WHERE json_valid(`event`.`payload`);--> statement-breakpoint
UPDATE `event`
SET `payload` = json_set(`payload`, '$.usage', json((SELECT `last_spend`.`payload` FROM `last_spend` WHERE `last_spend`.`session_id` = `event`.`session_id`) -> '$.usage'))
WHERE `type` = 'SessionEnded'
AND json_valid(`payload`)
AND coalesce(json_type(`payload`, '$.usage'), 'null') = 'null'
AND `session_id` IN (SELECT `last_spend`.`session_id` FROM `last_spend` WHERE json_type(`last_spend`.`payload`, '$.usage') = 'object');--> statement-breakpoint
UPDATE `event`
SET `payload` = CASE
	WHEN json_type((SELECT `last_spend`.`payload` FROM `last_spend` WHERE `last_spend`.`session_id` = `event`.`session_id`), '$.costSource') IS NULL
	THEN json_set(json_remove(`payload`, '$.costSource'), '$.costUsd', json_extract((SELECT `last_spend`.`payload` FROM `last_spend` WHERE `last_spend`.`session_id` = `event`.`session_id`), '$.costUsd'))
	ELSE json_set(`payload`, '$.costUsd', json_extract((SELECT `last_spend`.`payload` FROM `last_spend` WHERE `last_spend`.`session_id` = `event`.`session_id`), '$.costUsd'), '$.costSource', json_extract((SELECT `last_spend`.`payload` FROM `last_spend` WHERE `last_spend`.`session_id` = `event`.`session_id`), '$.costSource'))
END
WHERE `type` = 'SessionEnded'
AND json_valid(`payload`)
AND coalesce(json_type(`payload`, '$.costUsd'), 'null') = 'null'
AND `session_id` IN (SELECT `last_spend`.`session_id` FROM `last_spend` WHERE json_type(`last_spend`.`payload`, '$.costUsd') IN ('integer', 'real'));--> statement-breakpoint
DELETE FROM `event` WHERE `type` = 'SessionUsage';--> statement-breakpoint
DROP TABLE `last_spend`;
