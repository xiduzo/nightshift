import "varlock/auto-load";

import { createAuth } from "@nightshift/auth";
import { createDb } from "@nightshift/db";

import { ENV } from "./env";

export const auth = createAuth(
	{
		BETTER_AUTH_URL: ENV.BETTER_AUTH_URL,
		CORS_ORIGIN: ENV.CORS_ORIGIN,
		BETTER_AUTH_SECRET:
			ENV.BETTER_AUTH_SECRET ?? "schema-generation-only-signs-nothing",
	},
	createDb({ DATABASE_URL: ":memory:" }),
);
