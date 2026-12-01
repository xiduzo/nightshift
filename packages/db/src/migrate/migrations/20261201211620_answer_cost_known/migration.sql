-- An answer cost of an agent that is not a help agent, or of a place that
-- is not an agent entry, is removed. Device and Host have one version, so
-- the code reads only these agents and entries. Every other row stays.
DELETE FROM `answer_cost`
WHERE `agent` NOT IN ('builder', 'improver', 'explainer', 'field-writer', 'learner')
	OR (
		`entry` IS NOT NULL
		AND `entry` NOT IN ('run.why', 'run.improve', 'spend.saving', 'flow.improve', 'flow.move', 'flow.build', 'field.suggest')
	);
