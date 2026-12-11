import type { AgentEvent, AgentUsage, SessionLimit } from "../port";

type UsageLimit = { message: string; resetAt?: number };

export type SdkSignals = {
	usageLimit?: UsageLimit;
	networkError?: string;
	rejectedResetAt?: number;
	resultError?: string;
	resultUsage?: AgentUsage;
	limit?: SessionLimit;
	liveUsage?: AgentUsage;
	resultText?: string;
	done?: boolean;
	toolInputs?: Readonly<Record<string, unknown>>;
	hiddenTextIds?: ReadonlySet<string>;
};

export type HarnessProfile = {
	label: string;
	sessionEvent: string;
	createObserver: (session: {
		resumed: boolean;
	}) => (signals: SdkSignals, message: unknown) => SdkSignals;
	usageFromSignals?: boolean;
	toolInputFromSignals?: boolean;
	reportToolId?: string;
	artifactToolId?: string;
	createEventReader?: () => (message: unknown) => AgentEvent[];
	planEvent?: string;
	bridgedToolId?: (name: string) => string;
	nestedToolCalls?: (
		content: unknown,
	) => { name: string; input: unknown; failed: boolean }[];
};
