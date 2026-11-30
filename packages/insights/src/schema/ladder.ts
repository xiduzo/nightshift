import { sql } from "drizzle-orm";
import { doublePrecision, integer, pgView, text } from "drizzle-orm/pg-core";

import {
	BY_RULE,
	CHOICE,
	eventIs,
	jsonBool,
	jsonNumber,
	jsonText,
	lit,
	members,
	STEP,
	WORK,
} from "./keys";
import { usageEvent } from "./table";

export const LADDER_KIND = { work: WORK, choice: CHOICE } as const;

export const LADDER_RUNGS = members(STEP, "ladder.rung");

export const usageLadder = pgView("usage_ladder", {
	kind: text("kind").notNull(),
	rung: text("rung"),
	landings: integer("landings").notNull(),
	installs: integer("installs").notNull(),
	costed: integer("costed").notNull(),
	costUsd: doublePrecision("cost_usd").notNull(),
	decided: integer("decided").notNull(),
	unsure: integer("unsure").notNull(),
}).as(sql`
	WITH landed AS (
		SELECT
			install_id,
			${jsonText(STEP, "ladder.kind")} AS kind,
			${jsonText(STEP, "ladder.rung")} AS rung,
			${jsonNumber(STEP, "ladder.cost_usd")} AS cost_usd,
			${jsonBool(STEP, "ladder.unsure")} AS unsure
		FROM ${usageEvent}
		WHERE ${eventIs(STEP)}
	)
	SELECT
		kind,
		rung,
		count(*)::int AS landings,
		count(DISTINCT install_id)::int AS installs,
		count(cost_usd)::int AS costed,
		coalesce(sum(cost_usd), 0)::double precision AS cost_usd,
		count(*) FILTER (
			WHERE kind = ${lit(CHOICE)} AND rung <> ${lit(BY_RULE)} AND unsure IS NOT NULL
		)::int AS decided,
		count(*) FILTER (WHERE kind = ${lit(CHOICE)} AND unsure)::int AS unsure
	FROM landed
	WHERE kind IS NOT NULL AND rung IS NOT NULL
	GROUP BY GROUPING SETS ((kind, rung), (kind))
`);
