import { plugin } from "bun";

type KeptYjs = { nightshiftYjs?: Record<string, unknown> };
const kept = globalThis as KeptYjs;

kept.nightshiftYjs ??= { ...(await import("yjs")) };
const yjs = kept.nightshiftYjs;

plugin({
	name: "one-yjs-per-process",
	setup(build) {
		build.onLoad({ filter: /[\\/]yjs[\\/]dist[\\/]yjs\.mjs$/ }, () => ({
			exports: yjs,
			loader: "object",
		}));
	},
});
