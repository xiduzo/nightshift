import type { StatusKey } from "@nightshift/client";

export const STATUS_TONE: Record<StatusKey, { text: string; dot: string }> = {
	running: { text: "text-status-running", dot: "bg-status-running" },
	waiting: { text: "text-status-waiting", dot: "bg-status-waiting" },
	sleeping: { text: "text-status-sleeping", dot: "bg-status-sleeping" },
	finished: { text: "text-status-finished", dot: "bg-status-finished" },
	stopped: { text: "text-status-stopped", dot: "bg-status-stopped" },
	failed: { text: "text-status-failed", dot: "bg-status-failed" },
	interrupted: {
		text: "text-status-interrupted",
		dot: "bg-status-interrupted",
	},
	"nothing-to-do": {
		text: "text-muted-foreground",
		dot: "bg-muted-foreground",
	},
};
